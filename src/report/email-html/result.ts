export interface Result {
  module: string;
  platform: string;
  name: string;
  status: 'PASSED' | 'FAILED' | 'SKIPPED';
  duration: number;
  error: string;
  startTime: string;
  endTime: string;
}
