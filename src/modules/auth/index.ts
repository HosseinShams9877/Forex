// Public surface of the auth module. Modules and the app layer import from
// here, never from internal files.
export { LoginForm } from "./components/login-form";
export { RegisterForm } from "./components/register-form";
export { LogoutButton } from "./components/logout-button";
export { GuestOnly, AuthRequired, AdminOnly } from "./components/route-guards";
export {
  registerAction,
  loginAction,
  logoutAction,
  requireSession,
  requireAdmin,
  type AuthFormState,
} from "./server/actions";
export { registerSchema, loginSchema, type RegisterInput, type LoginInput } from "./lib/schemas";
