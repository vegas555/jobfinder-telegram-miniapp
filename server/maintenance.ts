let maintenanceEnabled = false;

export const MAINTENANCE_MESSAGE =
  "The bot is temporarily undergoing maintenance (Бот временно на технических работах)";

export function isMaintenanceEnabled(): boolean {
  return maintenanceEnabled;
}

export function toggleMaintenance(enabled: boolean): void {
  maintenanceEnabled = enabled;
}
