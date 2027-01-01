/** The environments with mock sign-in, until Cognito replaces it in slice 0c. Never production. */
const withMockSignIn: readonly string[] = ["staging"];

/**
 * The parameter with the key that signs mock sign-in's tokens, where the environment has it. The
 * deploy makes it (functions/mock-sign-in-key.sh), not Pulumi, whose state would keep a copy.
 */
export function mockSignInKey(stack: string): string | undefined {
  return withMockSignIn.includes(stack) ? `/judokisa/${stack}/mock-sign-in-key` : undefined;
}
