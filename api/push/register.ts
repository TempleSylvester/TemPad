import type { ApiRequest, ApiResponse } from '../_lib/push.ts';
import { handleRegister } from '../_lib/handlers.ts';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  await handleRegister(req, res);
}
