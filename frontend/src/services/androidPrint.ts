import { Capacitor, registerPlugin } from '@capacitor/core';

interface AndroidPrintPlugin {
  print(options: { jobName: string }): Promise<{ started: boolean }>;
}

const AndroidPrint = registerPlugin<AndroidPrintPlugin>('AndroidPrint');

export async function printCurrentPage(jobName: string): Promise<void> {
  if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android') {
    await AndroidPrint.print({ jobName });
    return;
  }

  window.print();
}
