/** The extra mock factory of the Scout filter editor suites: the sign-in gate that `ComingSoon` reads (Story 16.8). */
export const loginPromptMock = () => ({ useLoginPrompt: () => ({ requestLogin: async () => true }) });
