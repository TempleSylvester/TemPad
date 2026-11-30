import type { ApiRequest, ApiResponse } from '../_lib/push';
import { handleSendPush } from '../_lib/handlers';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  await handleSendPush(req, res);
}
