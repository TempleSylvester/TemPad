import type { ApiRequest, ApiResponse } from '../_lib/push.ts';
import { handleSendPush } from '../_lib/handlers.ts';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  await handleSendPush(req, res);
}
