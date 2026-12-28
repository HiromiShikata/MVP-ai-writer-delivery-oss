import { registerRestRoutes } from './adapter/endpoint/rest/registerRoutes';
import type { AppDependencies } from './appDependencies';

export type { AppDependencies } from './appDependencies';

export function createApp(
  dependencies: AppDependencies & { operatorNotificationEmail?: string },
) {
  return registerRestRoutes(dependencies);
}
