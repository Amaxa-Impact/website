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

interface Item {
  title: string;
  kind: "due_soon" | "overdue" | "live_soon";
  when: string;
}

interface Props {
  mentorName: string;
  orgName: string;
  logoUrl?: string | undefined;
  items: Item[];
  trainingUrl: string;
}

function describe(item: Item): string {
  switch (item.kind) {
    case "overdue":
      return `${item.title}: was due ${item.when}`;
    case "due_soon":
      return `${item.title}: due ${item.when}`;
    case "live_soon":
      return `${item.title}: live session starts soon`;
  }
}

export function TrainingReminderEmail({
  mentorName,
  orgName,
  logoUrl,
  items,
  trainingUrl,
}: Props) {
  return (
    <Html>
      <Head />
      <Preview>Your training needs a little attention</Preview>
      <Body style={main}>
        <Container style={container}>
          {logoUrl ? (
            <Img alt={orgName} height="40" src={logoUrl} />
          ) : (
            <Text style={brand}>{orgName}</Text>
          )}
          <Text style={paragraph}>Hi {mentorName},</Text>
          <Text style={paragraph}>A quick note about your training:</Text>
          {items.map((item) => (
            <Text key={`${item.kind}-${item.title}`} style={listItem}>
              • {describe(item)}
            </Text>
          ))}
          <Section style={{ margin: "24px 0" }}>
            <Button href={trainingUrl} style={button}>
              Open your training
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
const listItem = {
  color: "#2e1f54",
  fontSize: "15px",
  lineHeight: "22px",
  margin: "4px 0",
};
const small = { color: "#695e84", fontSize: "13px", lineHeight: "20px" };
const button = {
  backgroundColor: "#a84731",
  borderRadius: "999px",
  color: "#ffffff",
  fontSize: "15px",
  fontWeight: 600,
  padding: "12px 24px",
};
