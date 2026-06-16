import { withCors } from "../_shared/cors.ts";
import { biomassResponse } from "../_shared/read-api.ts";

Deno.serve(withCors(biomassResponse));

