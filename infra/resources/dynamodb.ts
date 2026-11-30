import * as aws from "@pulumi/aws";

// No explicit `name`: Pulumi generates one (cheeses-3f9a21c). The Lambda
// functions receive the real name through an environment variable.
export const cheesesTable = new aws.dynamodb.Table("cheeses", {
    billingMode: "PAY_PER_REQUEST", // on-demand: no idle cost
    hashKey: "cheeseId",
    attributes: [{ name: "cheeseId", type: "S" }],
});

export const tastingsTable = new aws.dynamodb.Table("tastings", {
    billingMode: "PAY_PER_REQUEST",
    hashKey: "tastingId",
    attributes: [
        { name: "tastingId", type: "S" },
        { name: "userId", type: "S" }, // must be declared because the index uses it
    ],
    globalSecondaryIndexes: [
        {
            name: "byUser", // must match IndexName in getMyTastings.ts
            hashKey: "userId",
            projectionType: "ALL",
        },
    ],
});

export const usersTable = new aws.dynamodb.Table("users", {
    billingMode: "PAY_PER_REQUEST",
    hashKey: "userId",
    attributes: [{ name: "userId", type: "S" }],
});