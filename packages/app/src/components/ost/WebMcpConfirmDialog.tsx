import { useEffect, useState } from 'react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { subscribeToConfirmations } from '@/lib/webmcpConfirm';

type Pending = Parameters<Parameters<typeof subscribeToConfirmations>[0]>[0];

/** Confirmation prompt shown when an AI agent (via WebMCP) requests a destructive action. */
export function WebMcpConfirmDialog() {
  const [pending, setPending] = useState<Pending>(null);

  useEffect(() => subscribeToConfirmations(setPending), []);

  return (
    <AlertDialog
      open={pending !== null}
      onOpenChange={(open) => {
        if (!open) pending?.resolve('declined');
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{pending?.title}</AlertDialogTitle>
          <AlertDialogDescription>{pending?.description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Decline</AlertDialogCancel>
          <AlertDialogAction onClick={() => pending?.resolve('confirmed')}>
            Allow
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
