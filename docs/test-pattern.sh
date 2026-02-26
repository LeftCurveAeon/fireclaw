#!/bin/bash

# Test Pattern Script
# Usage: ./test-pattern.sh "pattern" "text to test" [isRegex] [caseSensitive]
#
# Example:
#   ./test-pattern.sh '\b(c+a+z+z+o+)\b' 'This contains cazzo word' true false
#   ./test-pattern.sh 'fuck' 'This contains f*u*c*k' false false

PATTERN="$1"
TEXT="$2"
IS_REGEX="${3:-false}"
CASE_SENSITIVE="${4:-false}"

if [ -z "$PATTERN" ] || [ -z "$TEXT" ]; then
    echo "Usage: $0 <pattern> <text> [isRegex] [caseSensitive]"
    echo ""
    echo "Examples:"
    echo "  $0 '\\b(c+a+z+z+o+)\\b' 'This contains cazzo' true false"
    echo "  $0 'fuck' 'This contains fuck' false false"
    exit 1
fi

echo "Testing pattern..."
echo "  Pattern: $PATTERN"
echo "  Text: $TEXT"
echo "  Is Regex: $IS_REGEX"
echo "  Case Sensitive: $CASE_SENSITIVE"
echo ""

curl -s -X POST http://localhost:8787/api/debug/test-pattern \
  -H "Content-Type: application/json" \
  -d "{
    \"pattern\": \"$PATTERN\",
    \"text\": \"$TEXT\",
    \"isRegex\": $IS_REGEX,
    \"caseSensitive\": $CASE_SENSITIVE
  }" | python3 -m json.tool

echo ""
