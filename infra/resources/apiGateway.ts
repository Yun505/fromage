import * as aws from "@pulumi/aws";
import * as pulumi from "@pulumi/pulumi";
import { functions } from "./lambda";
import { distribution } from "./frontend";

export const api = new aws.apigatewayv2.Api("api", {
    protocolType: "HTTP",
    corsConfiguration: {
        // Exactly the CloudFront site, taken from the real distribution,
        allowOrigins: [pulumi.interpolate`https://${distribution.domainName}`],
        allowMethods: ["GET", "POST", "OPTIONS"],
        allowHeaders: ["content-type"],
    },
});

const routes = [
    { key: "getCheeses", routeKey: "GET /cheeses" },
    { key: "getCheeseById", routeKey: "GET /cheeses/{id}" }, // {id}: handlers read pathParams.id
    { key: "getPairings", routeKey: "GET /cheeses/{id}/pairings" },
    { key: "createTasting", routeKey: "POST /tastings" },
    { key: "getMyTastings", routeKey: "GET /tastings/me" },
];

for (const r of routes) {
    const fn = functions[r.key];

    const integration = new aws.apigatewayv2.Integration(`int-${r.key}`, {
        apiId: api.id,
        integrationType: "AWS_PROXY",
        integrationUri: fn.invokeArn,
        payloadFormatVersion: "2.0", // the event shape lambda.ts expects
    });

    new aws.apigatewayv2.Route(`route-${r.key}`, {
        apiId: api.id,
        routeKey: r.routeKey,
        target: pulumi.interpolate`integrations/${integration.id}`,
    });

    // "API Gateway may invoke this function".
    new aws.lambda.Permission(`perm-${r.key}`, {
        action: "lambda:InvokeFunction",
        function: fn.name,
        principal: "apigateway.amazonaws.com",
        sourceArn: pulumi.interpolate`${api.executionArn}/*/*`,
    });
}

export const stage = new aws.apigatewayv2.Stage("stage", {
    apiId: api.id,
    name: "$default",
    autoDeploy: true,
    defaultRouteSettings: {
        throttlingRateLimit: 10,
        throttlingBurstLimit: 20,
    },
});