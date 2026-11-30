import type { ApiRequest, ApiResponse } from '../_lib/push';
import { handleSyncReminders } from '../_lib/handlers';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  await handleSyncReminders(req, res);
}
