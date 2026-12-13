"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormField, fieldAria } from "@/components/auth/form-field";
import { PasswordInput } from "@/components/auth/password-input";
import { SubmitButton } from "@/components/auth/submit-button";
import { FormAlert } from "@/components/auth/form-alert";
import { apiPost } from "@/lib/api-client";
import { validate, type FieldErrors } from "@/lib/form";
import { setPendingEmail } from "@/lib/pending-email";
import { cn } from "@/lib/utils";
import { PROFILE_CREATED_FOR, PROFILE_CREATED_FOR_LABELS, registerSchema } from "@/lib/validation/auth";

type Gender = "MALE" | "FEMALE";

export function RegisterForm() {
  const router = useRouter();
  const [values, setValues] = useState({
    firstName: "",
    lastName: "",
    email: "",
    password: "",
    gender: "" as Gender | "",
    dateOfBirth: "",
    profileCreatedFor: "SELF",
  });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const set = (key: keyof typeof values) => (value: string) => {
    setValues((v) => ({ ...v, [key]: value }));
    setErrors((e) => ({ ...e, [key]: "" }));
  };

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFormError(null);
    const result = validate(registerSchema, values);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setPending(true);
    const res = await apiPost<{ email: string; message: string }>("/auth/register", result.data);
    setPending(false);
    if (!res.success) {
      setErrors(res.error.fields ?? {});
      setFormError(res.error.message);
      return;
    }
    setPendingEmail(res.data.email);
    toast.success(res.data.message);
    router.push("/verify-email");
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      <FormAlert message={formError} />

      <FormField id="profileCreatedFor" label="Creating this profile for" error={errors.profileCreatedFor}>
        <Select value={values.profileCreatedFor} onValueChange={set("profileCreatedFor")}>
          <SelectTrigger {...fieldAria("profileCreatedFor", errors.profileCreatedFor)} className="h-11 w-full">
            <SelectValue placeholder="Select" />
          </SelectTrigger>
          <SelectContent>
            {PROFILE_CREATED_FOR.map((v) => (
              <SelectItem key={v} value={v}>
                {PROFILE_CREATED_FOR_LABELS[v]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FormField>

      <div className="grid gap-5 sm:grid-cols-2">
        <FormField id="firstName" label="First name" error={errors.firstName}>
          <Input
            {...fieldAria("firstName", errors.firstName)}
            autoComplete="given-name"
            className="h-11"
            value={values.firstName}
            onChange={(e) => set("firstName")(e.target.value)}
          />
        </FormField>
        <FormField id="lastName" label="Last name" error={errors.lastName}>
          <Input
            {...fieldAria("lastName", errors.lastName)}
            autoComplete="family-name"
            className="h-11"
            value={values.lastName}
            onChange={(e) => set("lastName")(e.target.value)}
          />
        </FormField>
      </div>

      <fieldset className="space-y-1.5">
        <legend className="text-sm font-medium">Gender</legend>
        <div role="radiogroup" aria-label="Gender" className="grid grid-cols-2 gap-3">
          {(
            [
              ["FEMALE", "Female (bride)"],
              ["MALE", "Male (groom)"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={values.gender === value}
              onClick={() => set("gender")(value)}
              className={cn(
                "h-11 rounded-lg border text-sm font-medium transition-colors",
                values.gender === value
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-input bg-card hover:border-primary/50",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        {errors.gender ? (
          <p role="alert" className="text-xs font-medium text-destructive">
            {errors.gender}
          </p>
        ) : null}
      </fieldset>

      <FormField
        id="dateOfBirth"
        label="Date of birth"
        error={errors.dateOfBirth}
        hint="Minimum age: 18 for brides, 21 for grooms."
      >
        <Input
          {...fieldAria("dateOfBirth", errors.dateOfBirth, true)}
          type="date"
          min="1940-01-01"
          className="h-11"
          value={values.dateOfBirth}
          onChange={(e) => set("dateOfBirth")(e.target.value)}
        />
      </FormField>

      <FormField id="email" label="Email" error={errors.email}>
        <Input
          {...fieldAria("email", errors.email)}
          type="email"
          autoComplete="email"
          inputMode="email"
          className="h-11"
          value={values.email}
          onChange={(e) => set("email")(e.target.value)}
        />
      </FormField>

      <FormField
        id="password"
        label="Password"
        error={errors.password}
        hint="At least 8 characters, with a letter and a number."
      >
        <PasswordInput
          {...fieldAria("password", errors.password, true)}
          autoComplete="new-password"
          className="h-11"
          value={values.password}
          onChange={(e) => set("password")(e.target.value)}
        />
      </FormField>

      <SubmitButton pending={pending}>Create account</SubmitButton>

      <p className="text-center text-xs text-muted-foreground">
        By registering you agree to our{" "}
        <Link href="/terms" className="underline underline-offset-2 hover:text-foreground">
          Terms
        </Link>{" "}
        and{" "}
        <Link href="/privacy-policy" className="underline underline-offset-2 hover:text-foreground">
          Privacy Policy
        </Link>
        .
      </p>
    </form>
  );
}
