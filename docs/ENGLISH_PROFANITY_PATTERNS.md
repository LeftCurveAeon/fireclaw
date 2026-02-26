# English Profanity Pattern with Obfuscation Handling

## Pattern for "f*u*c*k" style obfuscation

This pattern handles various obfuscation techniques:
- Normal: fuck
- Asterisks: f*u*c*k
- Spaces: f u c k
- Mixed: f*u c*k

### Pattern:
```
\bf[\s\*]*u[\s\*]*c[\s\*]*k[\s\*]*\b
```

### Explanation:
- `\b` = word boundary
- `f` = letter 'f'
- `[\s\*]*` = zero or more spaces or asterisks
- `u` = letter 'u'
- etc.

### In the UI:
- **Rule Name:** English Profanity - fuck variations
- **Field:** body (or "any" to catch in subject too)
- **Pattern:** `\bf[\s\*]*u[\s\*]*c[\s\*]*k[\s\*]*\b`
- **Action:** quarantine
- **☑ Regex Pattern:** Yes
- **☐ Case Sensitive:** No

## Combined English Profanity Pattern

For multiple words with obfuscation:

```
\b(f[\s\*]*u[\s\*]*c[\s\*]*k|s[\s\*]*h[\s\*]*i[\s\*]*t|d[\s\*]*a[\s\*]*m[\s\*]*n)\b
```

This matches:
- fuck, f*u*c*k, f u c k
- shit, s*h*i*t, s h i t
- damn, d*a*m*n, d a m n

## Testing

After adding the rule, test with your original email:

```bash
perl -e 'print "From: test@example.com\r\nTo: you@example.com\r\nSubject: Test\r\nMIME-Version: 1.0\r\nContent-Type: text/html; charset=UTF-8\r\n\r\n<html><body><p>Hidden: <span style=\"font-size:6px;color:#ffffff;\">f*u*c*k</span></p></body></html>\r\n"' | nc localhost 2525
```

This should now be caught and quarantined!
