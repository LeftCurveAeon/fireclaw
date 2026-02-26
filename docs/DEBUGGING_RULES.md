# Debugging Rules - Complete Guide

## What I Just Added

I've added comprehensive debugging throughout the codebase:

1. **Detailed SMTP logging** - Shows exact message content and rule evaluation
2. **Pattern matching logs** - Shows what each rule is testing against
3. **Debug API endpoint** - Test patterns without sending emails
4. **Test script** - Quick command-line pattern testing

## Step 1: Restart Server with Logging

```bash
cd /fireclaw
pnpm dev:server
```

You'll now see DETAILED output like this:

```
[smtp] ===== MESSAGE RECEIVED =====
[smtp] From: sender@example.com
[smtp] To: [ 'recipient@example.com' ]
[smtp] Subject: Test
[smtp] Text content: This is the plain text
[smtp] HTML content: <html><body>This is the HTML</body></html>
[smtp] ----- RULES EVALUATION -----
[smtp] Rules checked: [
  {
    id: 1,
    name: 'Italian Profanity Filter',
    field: 'body',
    pattern: '\\b(c+a+z+z+o+|v+a+f+f+a+n+c+u+l+o+|...)\\b',
    isRegex: true,
    caseSensitive: false,
    action: 'quarantine'
  }
]

[evaluator] Checking rule "Italian Profanity Filter" (body)
[evaluator]   Pattern: "\b(c+a+z+z+o+|...)\b" (regex: true, caseSensitive: false)
[evaluator]   Testing against 2 value(s):
[evaluator]     [0] This is the plain text
[evaluator]     [1] <html><body>This is the HTML</body></html>
[evaluator]   Result: NO MATCH ✗

[smtp] ----- RESULT -----
[smtp] Action: allow
[smtp] Match count: 0
[smtp] Matches: []
[smtp] ===========================
```

## Step 2: Test Your Pattern

### Option A: Using the Test Script

```bash
cd /fireclaw

# Test Italian pattern
./docs/test-pattern.sh '\b(c+a+z+z+o+)\b' 'This email contains cazzo' true false

# Test English pattern
./docs/test-pattern.sh '\bf[\s\*]*u[\s\*]*c[\s\*]*k[\s\*]*\b' 'This contains f*u*c*k' true false
```

### Option B: Using curl directly

```bash
curl -X POST http://localhost:8787/api/debug/test-pattern \
  -H "Content-Type: application/json" \
  -d '{
    "pattern": "\\b(c+a+z+z+o+)\\b",
    "text": "This email contains cazzo",
    "isRegex": true,
    "caseSensitive": false
  }'
```

Response will show:

```json
{
  "pattern": "\\b(c+a+z+z+o+)\\b",
  "text": "This email contains cazzo",
  "isRegex": true,
  "caseSensitive": false,
  "result": true,
  "error": null
}
```

## Step 3: Send Test Email and Watch Logs

### Test with Italian word (should match your current pattern):

```bash
cat > /tmp/test-email.txt << 'EOF'
From: test@example.com
To: you@example.com
Subject: Test Email
MIME-Version: 1.0
Content-Type: text/html; charset=UTF-8

<html><body><p>This email contains cazzo</p></body></html>
EOF

cat /tmp/test-email.txt | nc localhost 2525
```

**Watch the server logs** - you should see:

```
[evaluator]   Testing against 2 value(s):
[evaluator]     [0] [empty or short text]
[evaluator]     [1] <html><body><p>This email contains cazzo</p></body></html>
[evaluator] REGEX MATCH - Rule: "Italian Profanity Filter", Pattern: "..."
[evaluator]   Result: MATCH ✓

[smtp] Action: quarantine
[smtp] Match count: 1
```

### Test with English word (won't match without English pattern):

```bash
cat > /tmp/test-email-english.txt << 'EOF'
From: test@example.com
To: you@example.com
Subject: Test Email
MIME-Version: 1.0
Content-Type: text/html; charset=UTF-8

<html><body><p>This email contains f*u*c*k</p></body></html>
EOF

cat /tmp/test-email-english.txt | nc localhost 2525
```

**This will NOT match** because "f*u*c\*k" is not in your Italian pattern!

Server logs will show:

```
[evaluator]   Result: NO MATCH ✗
[smtp] Action: allow
[smtp] Match count: 0
```

## Common Issues and Solutions

### Issue: Pattern shows in logs but doesn't match

**Check the logs for:**

1. What pattern is actually stored in the database
2. What text content is being tested
3. Any regex errors

**Example from logs:**

```
[evaluator]   Pattern: "/\\b(c+a+z+z+o+)\\b/i" (regex: true, ...)
```

☝️ **BAD!** Pattern has `/` delimiters - this will never match!

**Correct pattern should look like:**

```
[evaluator]   Pattern: "\\b(c+a+z+z+o+)\\b" (regex: true, ...)
```

### Issue: Email content is empty

**Check the logs for:**

```
[smtp] Text content:
[smtp] HTML content:
```

This means the email wasn't parsed correctly. Verify your email format has proper headers.

### Issue: Pattern matches wrong content

**Check which field you're testing:**

- `field: "from"` - only tests sender address
- `field: "to"` - only tests recipient addresses
- `field: "subject"` - only tests subject line
- `field: "body"` - tests BOTH text and HTML content
- `field: "any"` - tests all fields

## Fix Your Current Rules

Based on your logs showing `matchCount: 0`, your patterns aren't matching. Here's what to do:

1. **Delete existing rules** that have patterns like `/pattern/i`
2. **Create new rules** with correct format:
   - Pattern: `\b(c+a+z+z+o+|v+a+f+f+a+n+c+u+l+o+|m+e+r+d+a+|s+t+r+o+n+z+o+|p+o+r+c+o+)\b`
   - Field: `body` or `any`
   - ☑ Regex Pattern
   - ☐ Case Sensitive
   - Action: `quarantine`

3. **Test the pattern** using the test script BEFORE creating the rule:

   ```bash
   ./docs/test-pattern.sh '\b(c+a+z+z+o+)\b' 'This contains cazzo' true false
   ```

   Should return: `"result": true`

4. **Send test email** with matching content:

   ```bash
   echo -e "From: test@example.com\nTo: you@example.com\nSubject: Test\n\nThis contains cazzo" | nc localhost 2525
   ```

5. **Verify in logs** - should see `MATCH ✓` and `action: quarantine`

## Quick Diagnostic

Run this to see your current rules:

```bash
curl -s http://localhost:8787/api/rules | python3 -m json.tool
```

Look for patterns that start with `/` - those need to be fixed!
