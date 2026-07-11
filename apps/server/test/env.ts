/**
 * Test-speed overrides. Must be the FIRST import of flow.ts — ESM hoists
 * imports, so setting process.env in the test body would run after the
 * server module has already read these values into constants.
 */
process.env.NEEDLE_INTRO_MS = '300';
process.env.NEEDLE_OPPOSING_GUESS_MS = '600';
process.env.NEEDLE_CLUE_TIMEOUT_MS = '800';
process.env.NEEDLE_LOBBY_GRACE_MS = '300';
process.env.NEEDLE_AGENT_VOTE_MS = '600';
process.env.DB_PATH = ':memory:';
process.env.ADMIN_KEY = 'test-key';
