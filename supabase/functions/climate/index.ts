import { withCors } from "../_shared/cors.ts";
import { climateResponse } from "../_shared/read-api.ts";

Deno.serve(withCors(climateResponse));

