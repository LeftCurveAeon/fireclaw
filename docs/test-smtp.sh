#!/bin/bash
# Test SMTP firewall with proper delays and timeout

exec 3<>/dev/tcp/localhost/2525

# Function to read with timeout
read_response() {
    if read -t 2 -u 3 response; then
        echo "< $response"
        return 0
    else
        echo "< (timeout or connection closed)"
        return 1
    fi
}

# Read greeting
read_response

# EHLO
echo "> EHLO localhost"
echo "EHLO localhost" >&3
read_response

# MAIL FROM
echo "> MAIL FROM:<test@example.com>"
echo "MAIL FROM:<test@example.com>" >&3
read_response

# RCPT TO
echo "> RCPT TO:<you@example.com>"
echo "RCPT TO:<you@example.com>" >&3
read_response

# DATA
echo "> DATA"
echo "DATA" >&3
read_response

# Message body
echo "> (sending message body)"
cat >&3 << 'EOF'
From: test@example.com
To: you@example.com
Subject: Test

This contains fuck profanity
.
EOF

# Read response after message
echo "> (waiting for final response)"
read_response

# QUIT
echo "> QUIT"
echo "QUIT" >&3
read_response

exec 3>&-
