import { withCors } from "../_shared/cors.ts";
import { landContextResponse } from "../_shared/read-api.ts";

Deno.serve(withCors(landContextResponse));

