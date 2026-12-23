"use client";

import { AnimatePresence, motion, useAnimate, useReducedMotionConfig } from "motion/react";
import * as React from "react";
import { spring } from "@/lib/motion";
import { cn } from "@/lib/utils";

/**
 * Field wires a label, description and error message to one form control.
 *
 *   <Field invalid={!!error} required>
 *     <FieldLabel>Email</FieldLabel>
 *     <Input type="email" />
 *     <FieldDescription>We'll never share it.</FieldDescription>
 *     <FieldError>{error}</FieldError>
 *   </Field>
 *
 * The control picks up its id, aria-describedby, aria-invalid, required and disabled
 * from the field, so none of them need to be passed by hand.
 */

type FieldContextValue = {
  controlId: string;
  labelId: string;
  descriptionId: string;
  errorId: string;
  invalid: boolean;
  disabled: boolean;
  required: boolean;
  hasDescription: boolean;
  hasError: boolean;
  setHasDescription: (value: boolean) => void;
  setHasError: (value: boolean) => void;
};

const FieldContext = React.createContext<FieldContextValue | null>(null);

/** The surrounding Field's state, or null outside a Field. */
export function useField() {
  return React.useContext(FieldContext);
}

/**
 * Shakes the returned scope once each time `invalid` turns true, unless motion is reduced.
 * Every Eira form control uses it, so an error looks the same wherever it appears.
 */
export function useShakeOnInvalid<T extends Element>(invalid: boolean) {
  const [scope, animate] = useAnimate<T>();
  const reducedMotion = useReducedMotionConfig();
  const wasInvalid = React.useRef(invalid);

  React.useEffect(() => {
    if (invalid && !wasInvalid.current && !reducedMotion && scope.current) {
      animate(scope.current, { x: [0, -6, 5, -3, 2, 0] }, { duration: 0.36, ease: "easeOut" });
    }
    wasInvalid.current = invalid;
  }, [invalid, reducedMotion, animate, scope]);

  return scope;
}

/** Props a form control should spread to join its Field. Explicit props win. */
export function useFieldControlProps<
  P extends {
    id?: string;
    disabled?: boolean;
    required?: boolean;
    "aria-invalid"?: React.AriaAttributes["aria-invalid"];
    "aria-describedby"?: string;
  },
>(props: P) {
  const field = useField();
  if (!field) return props;

  const describedBy = [
    props["aria-describedby"],
    field.hasDescription ? field.descriptionId : undefined,
    field.invalid && field.hasError ? field.errorId : undefined,
  ]
    .filter(Boolean)
    .join(" ");

  return {
    ...props,
    id: props.id ?? field.controlId,
    disabled: props.disabled ?? (field.disabled || undefined),
    required: props.required ?? (field.required || undefined),
    "aria-invalid": props["aria-invalid"] ?? (field.invalid || undefined),
    "aria-describedby": describedBy || undefined,
  };
}

type FieldProps = React.ComponentProps<"div"> & {
  /** Marks the control invalid and shows the FieldError. */
  invalid?: boolean;
  disabled?: boolean;
  /** Marks the control required and adds an indicator to the label. */
  required?: boolean;
  /** Id for the control; generated when omitted. */
  controlId?: string;
};

function Field({
  invalid = false,
  disabled = false,
  required = false,
  controlId,
  className,
  ...props
}: FieldProps) {
  const generatedId = React.useId();
  const id = controlId ?? `field-${generatedId}`;
  const [hasDescription, setHasDescription] = React.useState(false);
  const [hasError, setHasError] = React.useState(false);

  const value = React.useMemo<FieldContextValue>(
    () => ({
      controlId: id,
      labelId: `${id}-label`,
      descriptionId: `${id}-description`,
      errorId: `${id}-error`,
      invalid,
      disabled,
      required,
      hasDescription,
      hasError,
      setHasDescription,
      setHasError,
    }),
    [id, invalid, disabled, required, hasDescription, hasError],
  );

  return (
    <FieldContext.Provider value={value}>
      <div
        data-slot="field"
        data-invalid={invalid || undefined}
        data-disabled={disabled || undefined}
        className={cn("group/field grid gap-1.5", className)}
        {...props}
      />
    </FieldContext.Provider>
  );
}

function FieldLabel({ className, children, ...props }: React.ComponentProps<"label">) {
  const field = useField();
  return (
    <label
      data-slot="field-label"
      id={field?.labelId}
      htmlFor={field?.controlId}
      className={cn(
        "flex w-fit items-center gap-1 text-sm leading-none font-medium select-none",
        "group-data-disabled/field:cursor-not-allowed group-data-disabled/field:opacity-50",
        className,
      )}
      {...props}
    >
      {children}
      {field?.required && (
        <span aria-hidden="true" className="text-destructive">
          *
        </span>
      )}
    </label>
  );
}

function FieldDescription({ className, ...props }: React.ComponentProps<"p">) {
  const field = useField();
  const setHasDescription = field?.setHasDescription;

  React.useEffect(() => {
    setHasDescription?.(true);
    return () => setHasDescription?.(false);
  }, [setHasDescription]);

  return (
    <p
      data-slot="field-description"
      id={field?.descriptionId}
      className={cn("text-xs leading-relaxed text-muted-foreground", className)}
      {...props}
    />
  );
}

type FieldErrorProps = Omit<React.ComponentProps<"p">, "children"> & {
  /** The message. Shown only while the Field is invalid and the message is non-empty. */
  children?: React.ReactNode;
};

/**
 * The error message. It slides open when the field becomes invalid and is announced
 * politely by screen readers. Rendered inside a live region that is always present, so
 * the announcement fires reliably.
 */
function FieldError({ className, children, ...props }: FieldErrorProps) {
  const field = useField();
  const visible = (field?.invalid ?? true) && children != null && children !== "";
  const setHasError = field?.setHasError;

  React.useEffect(() => {
    setHasError?.(visible);
    return () => setHasError?.(false);
  }, [setHasError, visible]);

  return (
    <div aria-live="polite" data-slot="field-error-region">
      <AnimatePresence initial={false}>
        {visible && (
          <motion.div
            key="error"
            initial={{ opacity: 0, height: 0, y: -4 }}
            animate={{ opacity: 1, height: "auto", y: 0 }}
            exit={{ opacity: 0, height: 0, y: -4 }}
            transition={spring.smooth}
            className="overflow-hidden"
          >
            <p
              data-slot="field-error"
              id={field?.errorId}
              className={cn(
                "flex items-start gap-1.5 text-xs leading-relaxed font-medium text-destructive",
                className,
              )}
              {...props}
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 16 16"
                fill="currentColor"
                className="mt-0.5 size-3.5 shrink-0"
              >
                <path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1Zm0 3.25a.75.75 0 0 1 .75.75v3.5a.75.75 0 0 1-1.5 0V5A.75.75 0 0 1 8 4.25Zm0 7.25a.875.875 0 1 1 0-1.75.875.875 0 0 1 0 1.75Z" />
              </svg>
              <span>{children}</span>
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export { Field, FieldDescription, FieldError, FieldLabel, type FieldProps };
