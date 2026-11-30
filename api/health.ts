import type { ApiRequest, ApiResponse } from './_lib/push';
import { handleHealth } from './_lib/handlers';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  await handleHealth(req, res);
}
