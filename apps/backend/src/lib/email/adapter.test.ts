import test from 'node:test';
import assert from 'node:assert/strict';
import { sendTemplatedEmail } from './adapter.js';
import { setSesClient } from './ses-client.js';
import { setDecryptApiKey, decryptApiKey } from '../ai-gateway/kms.js';
import { SESv2Client } from '@aws-sdk/client-sesv2';

process.env.SES_FROM_EMAIL_ADDRESS = 'notifications@festdaily.app';
process.env.BACKEND_PORT = '4000';

// Assigning `undefined` to a process.env key stores the string "undefined", so an unset original is restored by deleting the key.
function restoreEnv(key: string, original: string | undefined): void {
  if (original === undefined) {
    delete process.env[key];
  } else {
    process.env[key] = original;
  }
}

test('sendTemplatedEmail adapter tests', async (t) => {
  const originalDecryptApiKey = decryptApiKey;
  t.after(() => {
    setSesClient(null);
    setDecryptApiKey(originalDecryptApiKey);
  });

  await t.test('sends QUOTA_EXHAUSTION_WARNING email via SESv2Client successfully', async () => {
    const originalNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'development';

    try {
      let sentCommand: any = null;
      
      const mockSesClient = {
        send: async (command: any) => {
          sentCommand = command;
          return { MessageId: 'msg-12345' };
        }
      } as unknown as SESv2Client;

      setSesClient(mockSesClient);

      const messageId = await sendTemplatedEmail('QUOTA_EXHAUSTION_WARNING', 'user@example.com', {
        userName: 'Maria',
        queuedPostCount: 3,
        queuedDays: 5,
        windowDays: 14,
        apiKeyManagementUrl: 'https://festdaily.app/api-keys',
      });

      assert.equal(messageId, 'msg-12345');
      assert.ok(sentCommand);
      assert.equal(sentCommand.input.FromEmailAddress, 'notifications@festdaily.app');
      assert.deepEqual(sentCommand.input.Destination.ToAddresses, ['user@example.com']);
      
      const simpleContent = sentCommand.input.Content.Simple;
      assert.equal(simpleContent.Subject.Data, 'Action needed: some FestDaily posts are still waiting to be processed');
      assert.ok(simpleContent.Body.Html.Data.includes('Maria'));
      assert.ok(simpleContent.Body.Text.Data.includes('3'));
    } finally {
      restoreEnv('NODE_ENV', originalNodeEnv);
    }
  });

  await t.test('SES Html.Data is escaped and Text.Data is not for a script-bearing value (Story 0.i1a, AC2)', async () => {
    const originalNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'development';

    try {
      let sentCommand: any = null;
      setSesClient({
        send: async (command: any) => {
          sentCommand = command;
          return { MessageId: 'msg-escape' };
        },
      } as unknown as SESv2Client);

      const payload = `<script>alert(1)</script>"'&`;
      await sendTemplatedEmail('DANGEROUS_EVENT_MODERATOR_ALERT', 'mod@example.invalid', {
        eventName: payload,
        moderatorReviewUrl: 'https://festdaily.app/moderator/items',
      });

      const simple = sentCommand.input.Content.Simple;
      assert.ok(!simple.Body.Html.Data.includes('<script'));
      assert.ok(simple.Body.Html.Data.includes('&lt;script&gt;alert(1)&lt;/script&gt;&quot;&#39;&amp;'));
      assert.ok(simple.Body.Text.Data.includes(payload));
      assert.ok(!/[\r\n]/.test(simple.Subject.Data));
    } finally {
      restoreEnv('NODE_ENV', originalNodeEnv);
    }
  });

  await t.test('propagates SES send errors unmodified', async () => {
    const originalNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'development';

    try {
      const mockSesClient = {
        send: async () => {
          throw new Error('SES_SERVICE_DOWN');
        }
      } as unknown as SESv2Client;

      setSesClient(mockSesClient);

      await assert.rejects(
        async () => {
          await sendTemplatedEmail('INVALID_API_KEY_ALERT', 'user@example.com', {
            userName: 'John',
            invalidAttemptCount: 5,
            apiKeyManagementUrl: 'https://festdaily.app/api-keys',
          });
        },
        /SES_SERVICE_DOWN/
      );
    } finally {
      restoreEnv('NODE_ENV', originalNodeEnv);
    }
  });

  await t.test('stubs email send and logs to console if SES_FROM_EMAIL_ADDRESS is missing', async () => {
    const originalFrom = process.env.SES_FROM_EMAIL_ADDRESS;
    const originalNodeEnv = process.env.NODE_ENV;
    
    delete process.env.SES_FROM_EMAIL_ADDRESS;
    process.env.NODE_ENV = 'development';

    let sendCalled = false;
    const mockSesClient = {
      send: async () => {
        sendCalled = true;
        return { MessageId: 'msg-should-not-be-called' };
      }
    } as unknown as SESv2Client;
    
    setSesClient(mockSesClient);

    const logSpy = t.mock.method(console, 'info', () => {});

    try {
      const messageId = await sendTemplatedEmail('DANGEROUS_EVENT_MODERATOR_ALERT', 'moderator@example.com', {
        eventName: 'Dangerous Event',
        moderatorReviewUrl: 'https://festdaily.app/moderation',
      });

      assert.match(messageId, /^local-dev-/);
      assert.equal(sendCalled, false);
      assert.equal(logSpy.mock.callCount(), 1);
      const logged = String(logSpy.mock.calls[0].arguments[0]);
      assert.ok(logged.includes('Reason: SES_FROM_EMAIL_ADDRESS is unset'));
      assert.ok(logged.includes('To: moderator@example.com'));
      assert.ok(logged.includes('Template: DANGEROUS_EVENT_MODERATOR_ALERT'));
    } finally {
      logSpy.mock.restore();
      restoreEnv('SES_FROM_EMAIL_ADDRESS', originalFrom);
      restoreEnv('NODE_ENV', originalNodeEnv);
    }
  });

  await t.test('stubs email send and logs to console if NODE_ENV is test regardless of SES_FROM_EMAIL_ADDRESS', async () => {
    const originalFrom = process.env.SES_FROM_EMAIL_ADDRESS;
    const originalNodeEnv = process.env.NODE_ENV;

    process.env.SES_FROM_EMAIL_ADDRESS = 'notifications@festdaily.app';
    process.env.NODE_ENV = 'test';

    let sendCalled = false;
    const mockSesClient = {
      send: async () => {
        sendCalled = true;
        return { MessageId: 'msg-should-not-be-called' };
      }
    } as unknown as SESv2Client;

    setSesClient(mockSesClient);

    const logSpy = t.mock.method(console, 'info', () => {});

    try {
      const messageId = await sendTemplatedEmail('INVALID_API_KEY_ALERT', 'user@example.com', {
        userName: 'John',
        invalidAttemptCount: 5,
        apiKeyManagementUrl: 'https://festdaily.app/api-keys',
      });

      assert.match(messageId, /^local-dev-/);
      assert.equal(sendCalled, false);
      assert.equal(logSpy.mock.callCount(), 1);
      const logged = String(logSpy.mock.calls[0].arguments[0]);
      assert.ok(logged.includes('Reason: NODE_ENV is test'));
      assert.ok(logged.includes('To: user@example.com'));
      assert.ok(logged.includes('Template: INVALID_API_KEY_ALERT'));
    } finally {
      logSpy.mock.restore();
      restoreEnv('SES_FROM_EMAIL_ADDRESS', originalFrom);
      restoreEnv('NODE_ENV', originalNodeEnv);
    }
  });
});
