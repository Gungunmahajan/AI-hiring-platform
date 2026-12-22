import type { Metadata } from "next";
import { AuthShell } from "../AuthShell";
import { SignupForm } from "./SignupForm";

export const metadata: Metadata = { title: "Create HR account — AI Recruit" };

export default function Page() {
  return (
    <AuthShell>
      <SignupForm />
    </AuthShell>
  );
}
