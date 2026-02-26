#!/usr/bin/env python3
"""Test SMTP firewall with proper protocol handling"""

import smtplib
import time
from email.mime.text import MIMEText

print("Connecting to SMTP server...")
start = time.time()

try:
    # Connect to local SMTP firewall
    with smtplib.SMTP('localhost', 2525, timeout=5) as smtp:
        print(f"✓ Connected in {time.time() - start:.2f}s")

        # Create test message with profanity
        msg = MIMEText("This email contains fuck profanity that should be quarantined")
        msg['Subject'] = 'Test Email'
        msg['From'] = 'test@example.com'
        msg['To'] = 'you@example.com'

        print("Sending message...")
        send_start = time.time()

        # Send message
        smtp.send_message(msg)

        send_time = time.time() - send_start
        total_time = time.time() - start

        print(f"✓ Message sent in {send_time:.2f}s")
        print(f"✓ Total time: {total_time:.2f}s")
        print("\n✅ SUCCESS - SMTP server responded immediately!")

except TimeoutError as e:
    print(f"❌ TIMEOUT after {time.time() - start:.2f}s")
    print(f"Error: {e}")
except Exception as e:
    print(f"❌ ERROR: {e}")
