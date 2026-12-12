import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { accountRequest } from "@atharv/contracts";
import { z } from "zod";
import { Page, Body, Field, Action, ErrorText, Card } from "../src/ui";
import { apiAddress, useSession } from "../src/session";
type Mode = "login" | "register" | "forgot" | "reset";
const titles = {
  login: "Reader sign in",
  register: "Create an account",
  forgot: "Recover your account",
  reset: "Reset your password",
};
export default function SignIn() {
  const { signIn, restoreError, restore } = useSession();
  const [mode, setMode] = useState<Mode>("login"),
    [name, setName] = useState(""),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [token, setToken] = useState(""),
    [notice, setNotice] = useState("");
  const submit = useMutation({
    mutationFn: async () => {
      if (mode === "forgot") {
        if (!z.email().safeParse(email.trim()).success)
          throw new Error("Enter a valid email address.");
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
        )
          throw new Error(
            "Enter the recovery token and a password of 12 or more characters, up to 72 bytes.",
          );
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
      } else
        await signIn(email, password, mode === "register" ? name : undefined);
    },
  });
  function change(next: Mode) {
    setMode(next);
    setPassword("");
    setToken("");
    setNotice("");
    submit.reset();
  }
  if (restoreError)
    return (
      <Page title="Reconnect">
        <ErrorText error={restoreError} />
        <Action label="Retry connection" onPress={restore} />
      </Page>
    );
  return (
    <Page title={titles[mode]}>
      <Body muted>
        Explore the Atharvaveda through questions and passages from the
        knowledge library.
      </Body>
      <Card>
        {mode === "register" && (
          <Field
            label="Name"
            autoComplete="name"
            value={name}
            onChangeText={setName}
            maxLength={100}
          />
        )}
        {mode !== "reset" && (
          <Field
            label="Email address"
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
            secureTextEntry
            autoCapitalize="none"
            value={token}
            onChangeText={setToken}
          />
        )}
        {mode !== "forgot" && (
          <Field
            label="Password"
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
        {!!notice && <Body>{notice}</Body>}
        <Action
          label={
            submit.isPending
              ? "Please wait…"
              : {
                  login: "Sign in",
                  register: "Create account",
                  forgot: "Send recovery link",
                  reset: "Save password",
                }[mode]
          }
          onPress={() => submit.mutate()}
          disabled={submit.isPending}
        />
      </Card>
      {mode === "login" ? (
        <>
          <Action
            quiet
            label="Create an account"
            disabled={submit.isPending}
            onPress={() => change("register")}
          />
          <Action
            quiet
            label="Forgot password?"
            disabled={submit.isPending}
            onPress={() => change("forgot")}
          />
        </>
      ) : (
        <Action
          quiet
          label="Back to sign in"
          disabled={submit.isPending}
          onPress={() => change("login")}
        />
      )}
      {mode === "forgot" && (
        <Action
          quiet
          label="Enter recovery token"
          disabled={submit.isPending}
          onPress={() => change("reset")}
        />
      )}
    </Page>
  );
}
