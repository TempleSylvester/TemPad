import type { ApiRequest, ApiResponse } from '../_lib/push';
import { handleRegister } from '../_lib/handlers';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  await handleRegister(req, res);
}
