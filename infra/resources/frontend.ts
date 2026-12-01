import * as aws from "@pulumi/aws";
import * as pulumi from "@pulumi/pulumi";

// --- Private bucket for the built React files ---------------------------

export const bucket = new aws.s3.BucketV2("site", {
    // Lets `pulumi destroy` delete the bucket even when it contains files
    forceDestroy: true,
});

new aws.s3.BucketPublicAccessBlock("site-public-access", {
    bucket: bucket.id,
    blockPublicAcls: true,
    blockPublicPolicy: true,
    ignorePublicAcls: true,
    restrictPublicBuckets: true,
});

// --- CloudFront reads the bucket through Origin Access Control ----------

const oac = new aws.cloudfront.OriginAccessControl("site-oac", {
    originAccessControlOriginType: "s3",
    signingBehavior: "always",
    signingProtocol: "sigv4",
});

export const distribution = new aws.cloudfront.Distribution("site-cdn", {
    enabled: true,
    defaultRootObject: "index.html",
    priceClass: "PriceClass_100", // cheapest edge-location set
    origins: [
        {
            originId: "s3-site",
            domainName: bucket.bucketRegionalDomainName,
            originAccessControlId: oac.id,
        },
    ],
    defaultCacheBehavior: {
        targetOriginId: "s3-site",
        viewerProtocolPolicy: "redirect-to-https",
        allowedMethods: ["GET", "HEAD"],
        cachedMethods: ["GET", "HEAD"],
        compress: true,
        // AWS-managed "CachingOptimized" cache policy
        cachePolicyId: "658327ea-f89d-4fab-a63d-7e88639e58f6",
    },
    // Single-page-app routing: a refresh on /cheese/abc asks S3 for a
    // file that doesn't exist (S3 answers 403/404). Serve index.html so
    // React Router can render the page instead.
    customErrorResponses: [
        { errorCode: 403, responseCode: 200, responsePagePath: "/index.html" },
        { errorCode: 404, responseCode: 200, responsePagePath: "/index.html" },
    ],
    restrictions: { geoRestriction: { restrictionType: "none" } },
    viewerCertificate: { cloudfrontDefaultCertificate: true },
});

// Only this distribution may read the bucket (the OAC bucket policy
// you pasted by hand in Phase 3, now generated from the real ARNs).
new aws.s3.BucketPolicy("site-policy", {
    bucket: bucket.id,
    policy: pulumi
        .all([bucket.arn, distribution.arn])
        .apply(([bucketArn, distributionArn]) =>
            JSON.stringify({
                Version: "2012-10-17",
                Statement: [
                    {
                        Effect: "Allow",
                        Principal: { Service: "cloudfront.amazonaws.com" },
                        Action: "s3:GetObject",
                        Resource: `${bucketArn}/*`,
                        Condition: { StringEquals: { "AWS:SourceArn": distributionArn } },
                    },
                ],
            })
        ),
});