import {
  Body,
  Button,
  Container,
  Head,
  Html,
  Img,
  Preview,
  Section,
  Text,
} from "@react-email/components";

interface Props {
  mentorName: string;
  orgName: string;
  logoUrl?: string | undefined;
  sessionNumber: number;
  sessionDate: string;
  logUrl: string;
}

export function MentorReminderEmail({
  mentorName,
  orgName,
  logoUrl,
  sessionNumber,
  sessionDate,
  logUrl,
}: Props) {
  return (
    <Html>
      <Head />
      <Preview>Session {String(sessionNumber)} still needs a log</Preview>
      <Body style={main}>
        <Container style={container}>
          {logoUrl ? (
            <Img alt={orgName} height="40" src={logoUrl} />
          ) : (
            <Text style={brand}>{orgName}</Text>
          )}
          <Text style={paragraph}>Hi {mentorName},</Text>
          <Text style={paragraph}>
            Session {sessionNumber} on {sessionDate} doesn't have a log yet. It
            only takes a couple of minutes.
          </Text>
          <Section style={{ margin: "24px 0" }}>
            <Button href={logUrl} style={button}>
              Log the session
            </Button>
          </Section>
          <Text style={small}>
            You can turn these reminders off in the portal under Preferences.
          </Text>
        </Container>
      </Body>
    </Html>
  );
}

const main = {
  backgroundColor: "#faf9f7",
  fontFamily: "Helvetica, Arial, sans-serif",
};
const container = {
  backgroundColor: "#ffffff",
  borderRadius: "16px",
  margin: "32px auto",
  maxWidth: "480px",
  padding: "32px",
};
const brand = { color: "#2e1f54", fontSize: "20px", fontWeight: 600 };
const paragraph = { color: "#2e1f54", fontSize: "15px", lineHeight: "24px" };
const small = { color: "#695e84", fontSize: "13px", lineHeight: "20px" };
const button = {
  backgroundColor: "#a84731",
  borderRadius: "999px",
  color: "#ffffff",
  fontSize: "15px",
  fontWeight: 600,
  padding: "12px 24px",
};
