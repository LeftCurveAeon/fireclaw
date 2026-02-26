# Testing Guide for OC Firewall Rules

## Quick Diagnosis: Why Your Test Failed

Your test email contained **"f\*u\*c\*k"** but your regex pattern was looking for **Italian words** (cazzo, vaffanculo, merda, stronzo, porco).

**The pattern and test content must match!**

## Step-by-Step Testing

### 1. Watch the Server Logs

In a terminal, run:

```bash
cd /fireclaw
pnpm dev:server
```

You should see debug output like:

```
[smtp] Message evaluation: {
  from: 'test@example.com',
  action: 'quarantine',
  matchCount: 1,
  matches: [ { name: 'Italian Profanity Filter', action: 'quarantine' } ]
}
```

### 2. Test Italian Pattern

Your current pattern: `\b(c+a+z+z+o+|v+a+f+f+a+n+c+u+l+o+|m+e+r+d+a+|s+t+r+o+n+z+o+|p+o+r+c+o+)\b`

Test with Italian word:

```bash
echo "Subject: Test
From: test@example.com
To: you@example.com

This email contains cazzo" | nc localhost 2525
```

Expected: **QUARANTINED** ✅

### 3. Test English Pattern (if you added it)

Pattern: `\bf[\s\*]*u[\s\*]*c[\s\*]*k[\s\*]*\b`

Test with English word:

```bash
echo "Subject: Test
From: test@example.com
To: you@example.com

This email contains f*u*c*k" | nc localhost 2525
```

Expected: **QUARANTINED** ✅

### 4. Test with HTML (your original test)

```bash
perl -e 'print "From: test@example.com\r\nTo: you@example.com\r\nSubject: HTML Test\r\nMIME-Version: 1.0\r\nContent-Type: text/html; charset=UTF-8\r\n\r\n<html><body><p style=\"font-size:6px;color:#fff;\">cazzo</p></body></html>\r\n"' | nc localhost 2525
```

Expected: **QUARANTINED** ✅ (if Italian pattern exists and matches "cazzo")

### 5. Check What Was Logged

In the server logs, you should see:

```
[evaluator] REGEX MATCH - Rule: "Italian Profanity Filter", Pattern: "\b(c+a+z+z+o+|...)", Matched in: "<html><body>..."
[smtp] Message evaluation: { action: 'quarantine', matchCount: 1 }
```

### 6. Verify in Web UI

1. Go to http://localhost:3000/operations/quarantine
2. You should see the quarantined message there

## Common Issues

### Issue: Pattern doesn't match

**Symptoms:**

- Message forwarded instead of quarantined
- Server logs show: `matchCount: 0`

**Solutions:**

1. Check that pattern matches the actual content
2. Remove `/` delimiters from pattern if present
3. Use `field: "any"` instead of `field: "body"` to also search subject

### Issue: Regex error

**Symptoms:**

- Server logs show: `Invalid regex pattern in rule`

**Solutions:**

1. Test your regex at https://regex101.com first
2. Escape special characters: `\.`, `\*`, `\[`, etc.
3. Remove `/` delimiters

### Issue: Email forwarded anyway

**Symptoms:**

- Himalaya hangs (timeout)
- Message appears in upstream Gmail

**Solutions:**

1. Verify rule action is "quarantine" or "reject" (not "allow")
2. Check that rule is enabled (checkbox)
3. Verify pattern actually matches (see server logs)

## Testing Checklist

- [ ] Server is running and showing logs
- [ ] Rule exists in UI at http://localhost:3000/policies/rules
- [ ] Rule is enabled (green "YES" badge)
- [ ] Pattern matches test content
- [ ] Field is set correctly (body/any)
- [ ] Action is quarantine or reject
- [ ] Test email sent via nc localhost 2525
- [ ] Server logs show match
- [ ] Message appears in quarantine UI

## Need More Help?

Check these in order:

1. Server logs - what does it say about the message?
2. Rule list - is the rule enabled?
3. Pattern - does it match your test content?
4. Field - are you searching the right field?
