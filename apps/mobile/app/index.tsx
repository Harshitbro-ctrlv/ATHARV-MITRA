import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useMutation } from "@tanstack/react-query";
import { accountRequest } from "@atharv/contracts";
import { z } from "zod";
import {
  Page,
  Body,
  Field,
  Action,
  ErrorText,
  Card,
  useTheme,
} from "../src/ui";
import { apiAddress, useSession } from "../src/session";

type Mode = "login" | "register" | "forgot" | "reset";

const titles = {
  login: "Welcome back",
  register: "Create your account",
  forgot: "Recover your account",
  reset: "Reset your password",
};

export default function SignIn() {
  const { colors } = useTheme();
  return (
    <SafeAreaView
      edges={["top"]}
      style={{ flex: 1, backgroundColor: colors.background }}
    >
      <SignInForm />
    </SafeAreaView>
  );
}

function SignInForm() {
  const { signIn, restoreError, restore } = useSession();
  const { colors } = useTheme();
  const [mode, setMode] = useState<Mode>("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [token, setToken] = useState("");
  const [notice, setNotice] = useState("");

  const submit = useMutation({
    mutationFn: async () => {
      if (mode === "forgot") {
        if (!z.email().safeParse(email.trim()).success) {
          throw new Error("Enter a valid email address.");
        }
        await accountRequest(
          apiAddress(),
          "/auth/forgot-password",
          "POST",
          z.null(),
          { email: email.trim() },
        );
        setNotice(
          "If this address has an account, check your email for a recovery link.",
        );
      } else if (mode === "reset") {
        if (
          !token.trim() ||
          password.length < 12 ||
          new TextEncoder().encode(password).length > 72
        ) {
          throw new Error(
            "Enter the recovery token and a password of 12 or more characters, up to 72 bytes.",
          );
        }
        await accountRequest(
          apiAddress(),
          "/auth/reset-password",
          "POST",
          z.null(),
          { token: token.trim(), password },
        );
        setMode("login");
        setToken("");
        setPassword("");
        setNotice("Password updated. Sign in with your new password.");
      } else {
        await signIn(email, password, mode === "register" ? name : undefined);
      }
    },
  });

  function change(next: Mode) {
    setMode(next);
    setPassword("");
    setToken("");
    setNotice("");
    submit.reset();
  }

  if (restoreError) {
    return (
      <Page title="Reconnect" centered>
        <ErrorText error={restoreError} />
        <Action label="Retry connection" onPress={restore} />
      </Page>
    );
  }

  return (
    <Page title={titles[mode]} centered>
      <Text
        style={{
          fontSize: 15,
          lineHeight: 22,
          color: colors.muted,
          textAlign: "center",
          marginBottom: 6,
        }}
      >
        Explore the Atharvaveda through questions and cited passages.
      </Text>

      <Card>
        {mode === "register" && (
          <Field
            label="Name"
            placeholder="Your full name"
            autoComplete="name"
            value={name}
            onChangeText={setName}
            maxLength={100}
          />
        )}
        {mode !== "reset" && (
          <Field
            label="Email address"
            placeholder="you@example.com"
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            value={email}
            onChangeText={setEmail}
          />
        )}
        {mode === "reset" && (
          <Field
            label="Recovery token from email"
            placeholder="Paste recovery token"
            secureTextEntry
            autoCapitalize="none"
            value={token}
            onChangeText={setToken}
          />
        )}
        {mode !== "forgot" && (
          <Field
            label="Password"
            placeholder="Enter password"
            secureTextEntry
            autoCapitalize="none"
            autoComplete={
              mode === "login" ? "current-password" : "new-password"
            }
            value={password}
            onChangeText={setPassword}
          />
        )}

        <ErrorText error={submit.error} />
        {!!notice && <Body size={14}>{notice}</Body>}

        <Action
          label={
            {
              login: "Continue",
              register: "Create account",
              forgot: "Send recovery link",
              reset: "Save password",
            }[mode]
          }
          onPress={() => submit.mutate()}
          busy={submit.isPending}
        />
      </Card>

      <View style={{ alignItems: "center", gap: 12, marginTop: 4 }}>
        {mode === "login" ? (
          <>
            <Pressable
              disabled={submit.isPending}
              onPress={() => change("register")}
              hitSlop={8}
            >
              <Text style={{ fontSize: 14.5, color: colors.muted }}>
                Don&apos;t have an account?{" "}
                <Text style={{ color: colors.accent, fontWeight: "600" }}>
                  Sign up
                </Text>
              </Text>
            </Pressable>
            <Pressable
              disabled={submit.isPending}
              onPress={() => change("forgot")}
              hitSlop={8}
            >
              <Text style={{ fontSize: 14, color: colors.muted }}>
                Forgot password?
              </Text>
            </Pressable>
          </>
        ) : (
          <Pressable
            disabled={submit.isPending}
            onPress={() => change("login")}
            hitSlop={8}
          >
            <Text
              style={{
                fontSize: 14.5,
                color: colors.accent,
                fontWeight: "600",
              }}
            >
              Back to sign in
            </Text>
          </Pressable>
        )}

        {mode === "forgot" && (
          <Pressable
            disabled={submit.isPending}
            onPress={() => change("reset")}
            hitSlop={8}
          >
            <Text style={{ fontSize: 14, color: colors.muted }}>
              Have a recovery token? Enter it here
            </Text>
          </Pressable>
        )}
      </View>
    </Page>
  );
}
