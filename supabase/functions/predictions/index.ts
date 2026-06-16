import { withCors } from "../_shared/cors.ts";
import { predictionResponse } from "../_shared/predictions.ts";

Deno.serve(withCors(predictionResponse));
