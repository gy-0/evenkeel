/**
 * Bottom sheets that switch to the draggable vaul drawer in the redesign preview and stay Radix sheets otherwise.
 * Call sites use the same five parts either way; `side` only matters for the classic sheet.
 */
import type { ComponentProps, ReactNode } from "react";
import { useNext } from "@/design";
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "./drawer";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "./sheet";

type ContentProps = { className?: string; children?: ReactNode; side?: "bottom" | "right" | "left" | "top"; drawerClassName?: string };

// Stable component types (defined once), so a sheet's content never remounts on re-render.
function DrawerContentPart({ drawerClassName, children }: ContentProps) { return <DrawerContent className={drawerClassName}>{children}</DrawerContent>; }
function SheetContentPart({ className, side = "bottom", children }: ContentProps) { return <SheetContent side={side} className={className}>{children}</SheetContent>; }

export function useBottomSheet(enabled = true) {
  const next = useNext() && enabled;
  return next
    ? {
        drawer: true as const,
        Root: Drawer as (p: { open?: boolean; onOpenChange?: (o: boolean) => void; children?: ReactNode }) => ReactNode,
        Content: DrawerContentPart,
        Header: DrawerHeader as (p: ComponentProps<"div">) => ReactNode,
        Title: DrawerTitle as (p: { className?: string; children?: ReactNode }) => ReactNode,
        Description: DrawerDescription as (p: { className?: string; children?: ReactNode }) => ReactNode,
      }
    : {
        drawer: false as const,
        Root: Sheet as (p: { open?: boolean; onOpenChange?: (o: boolean) => void; children?: ReactNode }) => ReactNode,
        Content: SheetContentPart,
        Header: SheetHeader as (p: ComponentProps<"div">) => ReactNode,
        Title: SheetTitle as (p: { className?: string; children?: ReactNode }) => ReactNode,
        Description: SheetDescription as (p: { className?: string; children?: ReactNode }) => ReactNode,
      };
}
