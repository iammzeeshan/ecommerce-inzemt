# INZEMT contact form EmailJS template

Create a template in the EmailJS dashboard with these settings:

- **Template name:** INZEMT Website Contact
- **To email:** support@inzemt.info
- **From name:** {{from_name}}
- **Reply-to:** {{reply_to}}
- **Subject:** INZEMT website message: {{subject}}

## Email body

    A new message was sent from the INZEMT contact page.

    Name: {{from_name}}
    Reply email: {{reply_to}}
    Subject: {{subject}}

    Message:
    {{message}}

The form sends the variables from_name, reply_to, subject, and message.
Copy the generated Service ID and Template ID into .env.local. The public key is
already placed there; do not add an EmailJS private key to this frontend project.
