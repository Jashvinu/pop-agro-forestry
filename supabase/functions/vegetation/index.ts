import { withCors } from "../_shared/cors.ts";
import { vegetationResponse } from "../_shared/read-api.ts";

Deno.serve(withCors(vegetationResponse));

