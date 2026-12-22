import type { Metadata } from "next";
import { AuthShell } from "../AuthShell";
import { ForgotForm } from "./ForgotForm";

export const metadata: Metadata = { title: "Forgot password — AI Recruit" };

export default function Page() {
  return (
    <AuthShell>
      <ForgotForm />
    </AuthShell>
  );
}
