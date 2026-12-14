import { cn } from "@/lib/cn";

type AvatarProps = {
  name: string;
  person?: "user-one" | "user-two";
  size?: "sm" | "md" | "lg";
};

const SIZE = { sm: "size-8 text-label", md: "size-10 text-body-strong", lg: "size-14 text-heading" };

const PERSON = {
  "user-one": "bg-user-one-tint text-user-one-text ring-2 ring-user-one",
  "user-two": "bg-user-two-tint text-user-two-text ring-2 ring-user-two",
};

export function initialOf(name: string) {
  const first = Array.from(name.trim())[0];
  return first ? first.toLocaleUpperCase("pt-BR") : "?";
}

export function Avatar({ name, person, size = "md" }: AvatarProps) {
  return (
    <span
      role="img"
      aria-label={name}
      className={cn(
        "inline-flex shrink-0 select-none items-center justify-center rounded-pill font-display font-semibold",
        SIZE[size],
        person ? PERSON[person] : "bg-surface-inset text-ink",
      )}
    >
      {initialOf(name)}
    </span>
  );
}
