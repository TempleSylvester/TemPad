import type { ApiRequest, ApiResponse } from '../_lib/push';
import { handleTestPush } from '../_lib/handlers';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  await handleTestPush(req, res);
}
