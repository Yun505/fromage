import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyStructuredResultV2,
} from "aws-lambda";
import { getCheeses } from "./handlers/getCheeses";
import { getCheeseById } from "./handlers/getCheeseById";
import { getPairingsHandler } from "./handlers/getPairings";
import { createTasting } from "./handlers/createTasting";
import { getMyTastings } from "./handlers/getMyTastings";
import type { HandlerEvent, HandlerResult } from "./lib/handlerTypes";

type Handler = (e: HandlerEvent) => Promise<HandlerResult>;

function json(
  statusCode: number,
  body: unknown
): APIGatewayProxyStructuredResultV2 {
  return {
    statusCode,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
}

/**
 * Same job as toExpress() in local-server.ts, but for API Gateway:
 * translate the AWS event into our HandlerEvent, call the handler,
 * translate the HandlerResult into the shape API Gateway expects.
 */
function adapt(handler: Handler) {
  return async (
    event: APIGatewayProxyEventV2
  ): Promise<APIGatewayProxyStructuredResultV2> => {
    try {
      // API Gateway delivers the body as a STRING (sometimes base64),
      // not a parsed object like Express's express.json() gives us.
      let body: unknown = undefined;
      if (event.body) {
        const raw = event.isBase64Encoded
          ? Buffer.from(event.body, "base64").toString("utf8")
          : event.body;
        try {
          body = JSON.parse(raw);
        } catch {
          return json(400, { error: "Request body must be valid JSON" });
        }
      }

      // AWS types path parameter values as string | undefined;
      // our HandlerEvent wants plain strings.
      const pathParams: Record<string, string> = {};
      for (const [key, value] of Object.entries(event.pathParameters ?? {})) {
        if (value !== undefined) pathParams[key] = value;
      }

      // TEMPORARY identity until Cognito in Phase 6. See the warning
      // in Step 9 about what this means for a public API.
      const demoUserId = process.env.DEMO_USER_ID;

      const handlerEvent: HandlerEvent = {
        pathParams,
        queryParams: event.queryStringParameters ?? {},
        body,
        // Conditional spread: exactOptionalPropertyTypes forbids
        // passing userId: undefined explicitly.
        ...(demoUserId ? { userId: demoUserId } : {}),
      };

      const result = await handler(handlerEvent);
      return json(result.statusCode, result.body);
    } catch (err) {
      console.error(err); // ends up in CloudWatch Logs
      return json(500, { error: "Internal server error" });
    }
  };
}

// One exported function per endpoint. Each Lambda function in AWS
// points at a different export name from the SAME bundled file.
export const handleGetCheeses = adapt(getCheeses);
export const handleGetCheeseById = adapt(getCheeseById);
export const handleGetPairings = adapt(getPairingsHandler);
export const handleCreateTasting = adapt(createTasting);
export const handleGetMyTastings = adapt(getMyTastings);