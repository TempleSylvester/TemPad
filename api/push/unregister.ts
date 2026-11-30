import type { ApiRequest, ApiResponse } from '../_lib/push';
import { handleUnregister } from '../_lib/handlers';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  await handleUnregister(req, res);
}
