"use client";
import { PositionForm } from "../PositionForm";

// JD Builder (step 0 of the HR flow): the job details form. The AI then writes the short JD for HR to review and publish.
export function JdBuilder() {
  return (
    <div className="-mt-2">
      <PositionForm mode="builder" />
    </div>
  );
}
