pub(crate) fn split_sql_statements(script: &str) -> Vec<String> {
    let mut statements = Vec::new();
    let mut current = String::new();
    let mut chars = script.chars().peekable();
    let mut block_comment_depth = 0usize;
    let mut single_quote = false;
    let mut double_quote = false;
    let mut bracket_quote = false;
    let mut line_comment = false;
    let mut dollar_quote_tag: Option<String> = None;

    while let Some(ch) = chars.next() {
        current.push(ch);

        if line_comment {
            if ch == '\n' {
                line_comment = false;
            }
            continue;
        }

        if let Some(tag) = &dollar_quote_tag {
            if ch == '$' {
                let mut candidate = String::from("$");

                while let Some(next) = chars.peek().copied() {
                    candidate.push(next);
                    chars.next();
                    current.push(next);

                    if next == '$' {
                        break;
                    }
                }

                if &candidate == tag {
                    dollar_quote_tag = None;
                }
            }
            continue;
        }

        if block_comment_depth > 0 {
            if ch == '/' && matches!(chars.peek(), Some('*')) {
                current.push('*');
                chars.next();
                block_comment_depth += 1;
                continue;
            }

            if ch == '*' && matches!(chars.peek(), Some('/')) {
                current.push('/');
                chars.next();
                block_comment_depth -= 1;
            }

            continue;
        }

        if single_quote {
            if ch == '\'' {
                if matches!(chars.peek(), Some('\'')) {
                    current.push('\'');
                    chars.next();
                } else {
                    single_quote = false;
                }
            }
            continue;
        }

        if double_quote {
            if ch == '"' {
                double_quote = false;
            }
            continue;
        }

        if bracket_quote {
            if ch == ']' {
                bracket_quote = false;
            }
            continue;
        }

        match ch {
            '\'' => single_quote = true,
            '"' => double_quote = true,
            '[' => bracket_quote = true,
            '-' if matches!(chars.peek(), Some('-')) => {
                current.push('-');
                chars.next();
                line_comment = true;
            }
            '/' if matches!(chars.peek(), Some('*')) => {
                current.push('*');
                chars.next();
                block_comment_depth = 1;
            }
            '$' => {
                let mut probe = String::from("$");

                while let Some(next) = chars.peek().copied() {
                    if next == '$' {
                        probe.push(next);
                        current.push(next);
                        chars.next();
                        dollar_quote_tag = Some(probe);
                        break;
                    }

                    if next.is_ascii_alphanumeric() || next == '_' {
                        probe.push(next);
                        current.push(next);
                        chars.next();
                        continue;
                    }

                    break;
                }
            }
            ';' => {
                let trimmed = current.trim();
                if !trimmed.is_empty() {
                    statements.push(trimmed.trim_end_matches(';').trim().to_string());
                }
                current.clear();
            }
            _ => {}
        }
    }

    let trimmed = current.trim();
    if !trimmed.is_empty() {
        statements.push(trimmed.to_string());
    }

    statements
}

/// Scan a SQL script and extract the label for each result-producing statement.
///
/// A label is the text of the last single-line comment (`-- ...`) immediately
/// before a SELECT / WITH / EXEC / EXECUTE statement. Non-result statements
/// (DECLARE, INSERT, UPDATE, DELETE, CREATE, etc.) are skipped.
///
/// Returns one `Option<String>` per result-producing statement, in order.
pub(crate) fn extract_result_labels(script: &str) -> Vec<Option<String>> {
    let mut labels = Vec::new();
    let mut last_comment: Option<String> = None;

    for line in script.lines() {
        let trimmed = line.trim();

        if trimmed.is_empty() {
            continue;
        }

        if let Some(comment_text) = trimmed.strip_prefix("--") {
            let text = comment_text.trim();
            if !text.is_empty() && !text.starts_with('-') {
                last_comment = Some(text.to_string());
            }
            continue;
        }

        let lower = trimmed.to_ascii_lowercase();
        if lower.starts_with("select") || lower.starts_with("with") || lower.starts_with("exec") {
            labels.push(last_comment.take());
        } else {
            last_comment = None;
        }
    }

    labels
}

#[cfg(test)]
mod tests {
    use super::{extract_result_labels, split_sql_statements};

    #[test]
    fn single_statement_without_semicolon() {
        let result = split_sql_statements("SELECT 1");
        assert_eq!(result, vec!["SELECT 1"]);
    }

    #[test]
    fn multiple_semicolon_separated_statements() {
        let result = split_sql_statements("SELECT 1; SELECT 2; SELECT 3");
        assert_eq!(result, vec!["SELECT 1", "SELECT 2", "SELECT 3"]);
    }

    #[test]
    fn single_quoted_string_containing_semicolons() {
        let result = split_sql_statements("SELECT 'hello; world'");
        assert_eq!(result, vec!["SELECT 'hello; world'"]);
    }

    #[test]
    fn dollar_quoted_strings() {
        let result = split_sql_statements("SELECT $$body;here$$; SELECT 1");
        assert_eq!(result, vec!["SELECT $$body;here$$", "SELECT 1"]);
    }

    #[test]
    fn line_comments_containing_semicolons() {
        let result = split_sql_statements("SELECT 1 -- comment; not a separator\n; SELECT 2");
        assert_eq!(
            result,
            vec!["SELECT 1 -- comment; not a separator", "SELECT 2",]
        );
    }

    #[test]
    fn nested_block_comments() {
        let result = split_sql_statements("SELECT /* ; /* nested */ ; */ 1");
        assert_eq!(result, vec!["SELECT /* ; /* nested */ ; */ 1"]);
    }

    #[test]
    fn bracket_quoted_identifiers() {
        let result = split_sql_statements("SELECT [weird;name] FROM t");
        assert_eq!(result, vec!["SELECT [weird;name] FROM t"]);
    }

    #[test]
    fn empty_and_whitespace_only_input() {
        assert_eq!(split_sql_statements(""), Vec::<String>::new());
        assert_eq!(split_sql_statements("   "), Vec::<String>::new());
        assert_eq!(split_sql_statements("\n\t\n"), Vec::<String>::new());
    }

    #[test]
    fn trailing_semicolons_no_empty_statements() {
        let result = split_sql_statements("SELECT 1; SELECT 2;");
        assert_eq!(result, vec!["SELECT 1", "SELECT 2"]);
    }

    #[test]
    fn double_quoted_identifiers_containing_semicolons() {
        let result = split_sql_statements("SELECT \"col;name\" FROM t");
        assert_eq!(result, vec!["SELECT \"col;name\" FROM t"]);
    }

    #[test]
    fn mixed_features_in_one_script() {
        let script = "\
SELECT 'it''s; fine'; \
INSERT INTO [tbl;x] VALUES (1); \
/* block; comment */ SELECT 2; \
-- line; comment
SELECT $$tag;body$$";
        let result = split_sql_statements(script);
        assert_eq!(
            result,
            vec![
                "SELECT 'it''s; fine'",
                "INSERT INTO [tbl;x] VALUES (1)",
                "/* block; comment */ SELECT 2",
                "-- line; comment\nSELECT $$tag;body$$",
            ]
        );
    }

    #[test]
    fn labels_from_comments_before_selects() {
        let script = "\
DECLARE @id BIGINT = 1;

-- Order Data
SELECT * FROM Orders WHERE Id = @id;

-- Order Items
SELECT * FROM OrderItems WHERE Order_Id = @id;";
        let labels = extract_result_labels(script);
        assert_eq!(
            labels,
            vec![
                Some("Order Data".to_string()),
                Some("Order Items".to_string()),
            ]
        );
    }

    #[test]
    fn labels_missing_for_uncommented_selects() {
        let script = "\
SELECT 1;

-- Second query
SELECT 2;

SELECT 3;";
        let labels = extract_result_labels(script);
        assert_eq!(labels, vec![None, Some("Second query".to_string()), None,]);
    }

    #[test]
    fn labels_skip_non_result_statements() {
        let script = "\
-- Setup
DECLARE @x INT = 1;

-- Results
SELECT @x;";
        let labels = extract_result_labels(script);
        assert_eq!(labels, vec![Some("Results".to_string())]);
    }

    #[test]
    fn labels_with_exec_and_with() {
        let script = "\
-- CTE query
WITH cte AS (SELECT 1) SELECT * FROM cte;

-- Stored proc
EXEC sp_help;";
        let labels = extract_result_labels(script);
        assert_eq!(
            labels,
            vec![
                Some("CTE query".to_string()),
                Some("Stored proc".to_string()),
            ]
        );
    }

    #[test]
    fn labels_ignores_comment_separators() {
        let script = "\
-- ----------
-- Order Data
-- ----------
SELECT * FROM Orders;";
        let labels = extract_result_labels(script);
        assert_eq!(labels, vec![Some("Order Data".to_string())]);
    }
}
