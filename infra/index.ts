import * as pulumi from "@pulumi/pulumi";
import { cheesesTable, tastingsTable, usersTable } from "./resources/dynamodb";
import { stage } from "./resources/apiGateway";
import { bucket, distribution } from "./resources/frontend";

export const cheesesTableName = cheesesTable.name;
export const tastingsTableName = tastingsTable.name;
export const usersTableName = usersTable.name;

// Strip a trailing slash so the frontend can append "/cheeses" safely
export const apiUrl = stage.invokeUrl.apply((url) => url.replace(/\/$/, ""));

export const siteUrl = pulumi.interpolate`https://${distribution.domainName}`;
export const bucketName = bucket.bucket;
export const distributionId = distribution.id;