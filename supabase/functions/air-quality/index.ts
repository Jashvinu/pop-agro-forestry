import { withCors } from "../_shared/cors.ts";
import { airQualityResponse } from "../_shared/read-api.ts";

Deno.serve(withCors(airQualityResponse));

