use koto_core::secrets::{Keyring, KeyringError};

pub struct OsKeyring;

#[cfg(windows)]
fn entry(account: &str) -> Result<::keyring::Entry, KeyringError> {
    ::keyring::Entry::new("org.hrkt.koto-translate", account).map_err(|_| KeyringError)
}

#[cfg(windows)]
impl Keyring for OsKeyring {
    fn get(&self, account: &str) -> Result<Option<String>, KeyringError> {
        match entry(account)?.get_password() {
            Ok(value) => Ok(Some(value)),
            Err(::keyring::Error::NoEntry) => Ok(None),
            Err(_) => Err(KeyringError),
        }
    }

    fn set(&self, account: &str, value: &str) -> Result<(), KeyringError> {
        entry(account)?
            .set_password(value)
            .map_err(|_| KeyringError)
    }

    fn delete(&self, account: &str) -> Result<(), KeyringError> {
        match entry(account)?.delete_credential() {
            Ok(()) | Err(::keyring::Error::NoEntry) => Ok(()),
            Err(_) => Err(KeyringError),
        }
    }
}

#[cfg(not(windows))]
impl Keyring for OsKeyring {
    fn get(&self, _: &str) -> Result<Option<String>, KeyringError> {
        Ok(None)
    }

    fn set(&self, _: &str, _: &str) -> Result<(), KeyringError> {
        Err(KeyringError)
    }

    fn delete(&self, _: &str) -> Result<(), KeyringError> {
        Ok(())
    }
}
