import "@/app/globals.css";
import { SociqAuth } from "@/app/components/ui/sociq-auth";

export const metadata = {
  title: "Login | SOCIQ — Autonomous Content Engine",
  description: "Sign in to your SOCIQ workspace to discover, create, adapt, and schedule omnichannel social presence.",
};

export default function AuthLoginPage() {
  return <SociqAuth />;
}
