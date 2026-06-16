import { withCors } from "../_shared/cors.ts";
import { sarResponse } from "../_shared/read-api.ts";

Deno.serve(withCors(sarResponse));

