import { PauseIcon, PlayIcon, RotateCcwIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';

type Props = {
  isRunning: boolean;
  onPlayPause: () => void | Promise<void>;
  onReset: () => void;
  size?: 'sm' | 'lg';
};

export function TransportButtons({
  isRunning,
  onPlayPause,
  onReset,
  size = 'lg',
}: Props) {
  return (
    <div className="flex items-center gap-2">
      <Button type="button" size={size} onClick={onPlayPause}>
        {isRunning ? <PauseIcon /> : <PlayIcon />}
        {isRunning ? 'Pause' : 'Play'}
      </Button>
      <Button type="button" variant="outline" size={size} onClick={onReset}>
        <RotateCcwIcon />
        Reset
      </Button>
    </div>
  );
}
