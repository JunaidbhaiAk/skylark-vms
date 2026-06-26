import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold transition-colors",
  {
    variants: {
      variant: {
        default: "bg-primary/20 text-primary border border-primary/30",
        live: "bg-live/20 text-live border border-live/30",
        error: "bg-alert/20 text-alert border border-alert/30",
        warning: "bg-amber-500/20 text-amber-400 border border-amber-500/30",
        muted: "bg-surface text-text-muted border border-border",
        outline: "border border-border text-text-muted bg-transparent",
        secondary: "bg-card text-text-primary border border-border",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {
  dot?: boolean;
  pulse?: boolean;
}

function Badge({ className, variant, dot, pulse, children, ...props }: BadgeProps) {
  return (
    <div className={cn(badgeVariants({ variant }), className)} {...props}>
      {dot && (
        <span className="relative flex h-2 w-2 shrink-0">
          <span
            className={cn(
              "absolute inline-flex h-full w-full rounded-full opacity-75",
              pulse && "animate-ping",
              variant === "live" && "bg-live",
              variant === "error" && "bg-alert",
              variant === "warning" && "bg-amber-400",
              variant === "default" && "bg-primary",
              variant === "muted" && "bg-text-muted"
            )}
          />
          <span
            className={cn(
              "relative inline-flex h-2 w-2 rounded-full",
              variant === "live" && "bg-live",
              variant === "error" && "bg-alert",
              variant === "warning" && "bg-amber-400",
              variant === "default" && "bg-primary",
              variant === "muted" && "bg-text-muted"
            )}
          />
        </span>
      )}
      {children}
    </div>
  );
}

export { Badge, badgeVariants };
