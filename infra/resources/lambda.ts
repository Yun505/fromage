import * as aws from "@pulumi/aws";
import * as pulumi from "@pulumi/pulumi";
import * as path from "path";
import { cheesesTable, tastingsTable, usersTable } from "./dynamodb";

// e.g. "fromage-dev": used to build readable, unique function names
const prefix = `${pulumi.getProject()}-${pulumi.getStack()}`;

// --- IAM: who the functions run as, and what they may do ---------------

const role = new aws.iam.Role("lambda-role", {
    // Trust policy: "the Lambda service may assume this role"
    assumeRolePolicy: aws.iam.assumeRolePolicyForPrincipal({
        Service: "lambda.amazonaws.com",
    }),
});

// Lets functions write logs to CloudWatch
new aws.iam.RolePolicyAttachment("lambda-logs", {
    role: role.name,
    policyArn: aws.iam.ManagedPolicy.AWSLambdaBasicExecutionRole,
});

// Least privilege, computed from the real table ARNs. No account IDs or
// regions typed by hand, so they can't be wrong.
new aws.iam.RolePolicy("lambda-dynamo", {
    role: role.name,
    policy: pulumi
        .all([cheesesTable.arn, tastingsTable.arn])
        .apply(([cheesesArn, tastingsArn]) =>
            JSON.stringify({
                Version: "2012-10-17",
                Statement: [
                    {
                        Effect: "Allow",
                        Action: ["dynamodb:GetItem", "dynamodb:Scan"],
                        Resource: cheesesArn,
                    },
                    {
                        Effect: "Allow",
                        Action: ["dynamodb:PutItem", "dynamodb:Query"],
                        // The index is authorized as its own resource
                        Resource: [tastingsArn, `${tastingsArn}/index/byUser`],
                    },
                ],
            })
        ),
});

// --- Code: one bundle, used by all five functions -----------------------

const code = new pulumi.asset.AssetArchive({
    "lambda.js": new pulumi.asset.FileAsset(
        path.resolve(__dirname, "../../backend/dist/lambda.js")
    ),
});

// --- The five functions -------------------------------------------------

const specs = [
    { key: "getCheeses", handler: "lambda.handleGetCheeses", needsUser: false },
    { key: "getCheeseById", handler: "lambda.handleGetCheeseById", needsUser: false },
    { key: "getPairings", handler: "lambda.handleGetPairings", needsUser: false },
    { key: "createTasting", handler: "lambda.handleCreateTasting", needsUser: true },
    { key: "getMyTastings", handler: "lambda.handleGetMyTastings", needsUser: true },
];

export const functions: Record<string, aws.lambda.Function> = {};

for (const spec of specs) {
    const name = `${prefix}-${spec.key}`;

    // Create the log group ourselves so Pulumi owns it. Lambda would
    // otherwise create it behind our back and `pulumi destroy` would
    // leave it (and its storage charges) behind. Retention caps the cost.
    const logGroup = new aws.cloudwatch.LogGroup(`logs-${spec.key}`, {
        name: `/aws/lambda/${name}`,
        retentionInDays: 14,
    });

    functions[spec.key] = new aws.lambda.Function(
        `fn-${spec.key}`,
        {
            name,
            runtime: "nodejs22.x",
            handler: spec.handler,
            role: role.arn,
            code,
            memorySize: 256,
            timeout: 10,
            environment: {
                variables: {
                    CHEESES_TABLE: cheesesTable.name,
                    TASTINGS_TABLE: tastingsTable.name,
                    USERS_TABLE: usersTable.name,
                    ...(spec.needsUser ? { DEMO_USER_ID: "demo-user" } : {}),
                },
            },
        },
        { dependsOn: [logGroup] }
    );
}