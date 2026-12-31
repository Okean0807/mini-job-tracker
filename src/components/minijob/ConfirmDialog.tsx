import type { ReactNode } from "react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { buttonVariants } from "@/components/ui/button";
import { useT } from "@/lib/i18n";

/** Rückfrage in der App statt `window.confirm` (in mobilen WebViews nicht verlässlich). */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  destructive = false,
  onConfirm,
  onClose,
  testId,
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => void;
  onClose: () => void;
  testId: string;
}) {
  const { t } = useT();
  return (
    <AlertDialog open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      {/* über LocalDataImportPrompt (z-[70]) */}
      <AlertDialogContent
        className="z-[80] w-[calc(100%-2rem)] max-w-md rounded-2xl"
        data-testid={testId}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-2">{children}</div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="gap-2">
          <AlertDialogCancel className="mt-0" data-testid={`${testId}-cancel`}>
            {t("action.cancel")}
          </AlertDialogCancel>
          <AlertDialogAction
            className={`h-auto min-h-9 whitespace-normal ${
              destructive ? buttonVariants({ variant: "destructive" }) : ""
            }`}
            data-testid={`${testId}-ok`}
            onClick={onConfirm}
          >
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
