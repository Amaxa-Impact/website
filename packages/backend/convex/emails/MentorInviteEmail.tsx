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
  inviteUrl: string;
}

export function MentorInviteEmail({
  mentorName,
  orgName,
  logoUrl,
  inviteUrl,
}: Props) {
  return (
    <Html>
      <Head />
      <Preview>You're invited to mentor with {orgName}</Preview>
      <Body style={main}>
        <Container style={container}>
          {logoUrl ? (
            <Img alt={orgName} height="40" src={logoUrl} />
          ) : (
            <Text style={brand}>{orgName}</Text>
          )}
          <Text style={paragraph}>Hi {mentorName},</Text>
          <Text style={paragraph}>
            You've been invited to mentor with {orgName}. Your training, weekly
            guide and session notes are all in one place.
          </Text>
          <Section style={{ margin: "24px 0" }}>
            <Button href={inviteUrl} style={button}>
              Get started
            </Button>
          </Section>
          <Text style={small}>
            This link works once and expires in 7 days. If you weren't expecting
            it, you can ignore this email.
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
