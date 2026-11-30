import type { ApiRequest, ApiResponse } from '../_lib/push.ts';
import { handleSyncReminders } from '../_lib/handlers.ts';

export default async function handler(req: ApiRequest, res: ApiResponse) {
  await handleSyncReminders(req, res);
}
