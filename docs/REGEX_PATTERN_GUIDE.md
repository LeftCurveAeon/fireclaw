# Regex Pattern Guide for OC Firewall

## The Problem

If you entered patterns like `/\b(c+a+z+z+o+)\b/i` in the Pattern field, they won't work correctly because you included the JavaScript regex delimiters (`/`) and flags (`i`).

## How to Fix Your Existing Rules

1. Go to http://localhost:3000/policies/rules
2. Delete the rules that have patterns starting with `/`
3. Re-create them with the correct format (see below)

## Correct Pattern Format

### For Regex Patterns:

**Pattern field:** Enter ONLY the pattern, without `/` delimiters
- ✅ Correct: `\b(c+a+z+z+o+)\b`
- ❌ Wrong: `/\b(c+a+z+z+o+)\b/i`

**Checkboxes:**
- ☑ **Regex Pattern**: Check this box
- ☐ **Case Sensitive**: Uncheck for case-insensitive (equivalent to the `i` flag)

### Example Italian Profanity Filters

Here are your patterns in the correct format:

| Rule Name | Field | Pattern | Regex | Case Sensitive |
|-----------|-------|---------|-------|----------------|
| Italian Profanity - cazzo | body | `\b(c+a+z+z+o+)\b` | ☑ Yes | ☐ No |
| Italian Profanity - vaffanculo | body | `\b(v+a+f+f+a+n+c+u+l+o+)\b` | ☑ Yes | ☐ No |
| Italian Profanity - merda | body | `\b(m+e+r+d+a+)\b` | ☑ Yes | ☐ No |
| Italian Profanity - stronzo | body | `\b(s+t+r+o+n+z+o+)\b` | ☑ Yes | ☐ No |
| Italian Profanity - porco | body | `\b(p+o+r+c+o+)\b` | ☑ Yes | ☐ No |

### Combined Pattern (More Efficient)

Instead of 5 separate rules, you can create one rule with all patterns:

- **Rule Name:** Italian Profanity Filter
- **Field:** body
- **Pattern:** `\b(c+a+z+z+o+|v+a+f+f+a+n+c+u+l+o+|m+e+r+d+a+|s+t+r+o+n+z+o+|p+o+r+c+o+)\b`
- **Action:** quarantine (or reject)
- **Regex Pattern:** ☑ Yes
- **Case Sensitive:** ☐ No

## How the Pattern Works

The pattern `c+a+z+z+o+` works as follows:
- `c+` = one or more 'c' letters
- `a+` = one or more 'a' letters
- `z+` = one or more 'z' letters
- `z+` = one or more 'z' letters
- `o+` = one or more 'o' letters

This will match:
- `cazzo` (normal spelling)
- `caazzo` (one extra 'a')
- `caaazzzzo` (multiple extra letters)
- `ccaaazzzooo` (obfuscation attempts)

The `\b` word boundaries ensure it only matches whole words, not parts of other words.

## Testing Your Patterns

After creating the rules, test with your email:

```bash
perl -e 'print "From: test\@example.com\r\nTo: you\@example.com\r\nSubject: Test\r\n\r\ncazzo test\r\n"' | nc localhost 2525
```

The message should be quarantined, and you should see it in the quarantine section of the web UI.

## Checking Logs

Watch the server logs to see rule evaluation:
```bash
cd apps/server
pnpm dev
```

You should see messages about rule matches in the console output.

## Auto-Cleanup Feature

The frontend now automatically strips `/` delimiters if you accidentally include them, so if you enter `/pattern/i`, it will automatically clean it to `pattern` and set case-insensitive matching.
